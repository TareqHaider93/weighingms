import { describe, expect, it } from "vitest";

import { createPinHasher } from "./pin-hasher";

// A low cost keeps the tests fast; the real default is much higher.
const hasher = createPinHasher({ cost: 1024 });

describe("PIN hasher", () => {
  it("stores a hash that does not contain the PIN", async () => {
    const stored = await hasher.hash("4821");

    expect(stored).not.toContain("4821");
    expect(stored.startsWith("scrypt$")).toBe(true);
  });

  it("uses a different salt every time", async () => {
    const first = await hasher.hash("4821");
    const second = await hasher.hash("4821");

    expect(first).not.toBe(second);
  });

  it("accepts the right PIN", async () => {
    const stored = await hasher.hash("4821");

    expect(await hasher.verify("4821", stored)).toBe(true);
  });

  it("rejects a wrong PIN", async () => {
    const stored = await hasher.hash("4821");

    expect(await hasher.verify("4822", stored)).toBe(false);
    expect(await hasher.verify("", stored)).toBe(false);
  });

  it("verifies a hash made with a different cost", async () => {
    const stored = await createPinHasher({ cost: 2048 }).hash("4821");

    expect(await hasher.verify("4821", stored)).toBe(true);
  });

  it.each([
    "",
    "plain-text",
    "scrypt$",
    "scrypt$x$y",
    "other$1024$8$1$c2FsdA$aGFzaA",
    "scrypt$abc$8$1$c2FsdA$aGFzaA",
    "scrypt$1024$8$1$$",
  ])(
    "returns false, without throwing, for the stored value %j",
    async (bad) => {
      expect(await hasher.verify("4821", bad)).toBe(false);
    },
  );
});
